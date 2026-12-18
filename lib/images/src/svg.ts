import { type Document, DOMParser, type Element, type Node, XMLSerializer } from "@xmldom/xmldom";

// SVG upload sanitiser (stack-decision.md section 5): an allow list of elements and attributes. Scripts, event
// handlers, foreignObject, animation, external references and processing instructions are removed.

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

const ELEMENTS = new Set(
  [
    "svg", "g", "defs", "symbol", "use", "title", "desc", "path", "rect", "circle", "ellipse", "line", "polyline",
    "polygon", "text", "tspan", "lineargradient", "radialgradient", "stop", "clippath", "mask", "pattern", "style",
    "image", "filter", "fegaussianblur", "feoffset", "feblend", "fecolormatrix", "feflood", "fecomposite", "femerge",
    "femergenode", "femorphology",
  ].map((e) => e.toLowerCase()),
);
// Elements whose children are kept when the element itself is dropped.
const UNWRAP = new Set(["a", "switch"]);

const ATTRIBUTES = new Set(
  [
    "id", "class", "style", "d", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr",
    "width", "height", "viewbox", "preserveaspectratio", "points", "transform", "fill", "fill-opacity", "fill-rule",
    "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray",
    "stroke-dashoffset", "stroke-opacity", "opacity", "clip-path", "clip-rule", "mask", "offset", "stop-color",
    "stop-opacity", "gradientunits", "gradienttransform", "spreadmethod", "patternunits", "patterntransform",
    "patterncontentunits", "maskunits", "maskcontentunits", "clippathunits", "font-family", "font-size",
    "font-weight", "font-style", "text-anchor", "dominant-baseline", "letter-spacing", "word-spacing", "dx", "dy",
    "rotate", "textlength", "lengthadjust", "display", "visibility", "overflow", "color", "version", "filter",
    "filterunits", "primitiveunits", "flood-color", "flood-opacity", "stddeviation", "in", "in2", "result", "mode",
    "operator", "k1", "k2", "k3", "k4", "values", "type", "radius", "isolation", "mix-blend-mode", "enable-background",
    "xml:space", "href", "xlink:href", "color-interpolation-filters", "color-interpolation", "aria-hidden", "aria-label", "role", "focusable",
  ].map((a) => a.toLowerCase()),
);

const RASTER_DATA = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;

export class SvgRejectedError extends Error {}

export type SanitizedSvg = { bytes: Uint8Array; removed: string[] };

// CSS in a style attribute or element: no imports, no url() other than a local fragment, no legacy script hooks.
export function cleanCss(css: string): string {
  return css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\(\s*(['"]?)\s*(?!#)[^)]*\)/gi, "none")
    .replace(/expression\s*\(|-moz-binding|behavior\s*:/gi, "");
}

const unsafeValue = (v: string) => /javascript:|vbscript:|data:(?!image\/(?:png|jpeg|webp|gif);base64,)/i.test(v.replace(/[\s\u0000-\u001f]/g, ""));

function cleanHref(el: Element, value: string): string | null {
  const v = value.trim();
  if (/^#[A-Za-z_][\w.:-]*$/.test(v)) return v;
  if ((el.localName ?? "").toLowerCase() === "image" && RASTER_DATA.test(v)) return v;
  return null;
}

export function sanitizeSvg(input: Uint8Array): SanitizedSvg {
  let source = new TextDecoder("utf-8", { fatal: true }).decode(input).replace(/^\uFEFF/, "");
  const removed: string[] = [];
  if (/<!ENTITY/i.test(source)) throw new SvgRejectedError("entity declarations are not allowed");
  // A DOCTYPE without an internal subset carries nothing the image needs.
  source = source.replace(/<!DOCTYPE[^[>]*>/i, () => {
    removed.push("doctype");
    return "";
  });
  if (/<!DOCTYPE/i.test(source)) throw new SvgRejectedError("a DOCTYPE with an internal subset is not allowed");

  let doc: Document;
  try {
    doc = new DOMParser({ onError: (level: string, msg: string) => { if (level !== "warning") throw new SvgRejectedError(msg); } }).parseFromString(
      source,
      "image/svg+xml",
    );
  } catch (error) {
    throw new SvgRejectedError(`not well-formed SVG: ${(error as Error).message.split("\n")[0]}`);
  }
  const root = doc.documentElement;
  if (!root || root.localName !== "svg" || root.namespaceURI !== SVG_NS) throw new SvgRejectedError("the root element is not an SVG element");

  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 7 || child.nodeType === 8) {
        removed.push(child.nodeType === 7 ? "processing-instruction" : "comment");
        node.removeChild(child);
        continue;
      }
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      const name = (el.localName ?? "").toLowerCase();
      if (el.namespaceURI !== SVG_NS || !ELEMENTS.has(name)) {
        if (el.namespaceURI === SVG_NS && UNWRAP.has(name)) {
          removed.push(name);
          walk(el);
          while (el.firstChild) node.insertBefore(el.firstChild, el);
          node.removeChild(el);
          continue;
        }
        removed.push(name);
        node.removeChild(el);
        continue;
      }
      for (const attr of Array.from(el.attributes)) {
        const aname = attr.name.toLowerCase();
        const isNsDecl = aname === "xmlns" || aname.startsWith("xmlns:");
        if (isNsDecl) {
          if (aname === "xmlns" || (aname === "xmlns:xlink" && attr.value === XLINK_NS)) continue;
          removed.push(`@${aname}`);
          el.removeAttributeNode(attr);
          continue;
        }
        if (!ATTRIBUTES.has(aname) || (attr.namespaceURI && attr.namespaceURI !== XLINK_NS && aname !== "xml:space")) {
          removed.push(`@${aname}`);
          el.removeAttributeNode(attr);
          continue;
        }
        if (aname === "href" || aname === "xlink:href") {
          const kept = cleanHref(el, attr.value);
          if (kept === null) {
            removed.push(`@${aname}`);
            el.removeAttributeNode(attr);
          }
          continue;
        }
        if (aname === "style") {
          attr.value = cleanCss(attr.value);
          continue;
        }
        if (unsafeValue(attr.value) || /url\(\s*['"]?\s*(?!#)/i.test(attr.value)) {
          removed.push(`@${aname}`);
          el.removeAttributeNode(attr);
        }
      }
      // An image element must keep a raster data source, or it goes.
      if (name === "image" && !el.getAttribute("href") && !el.getAttributeNS(XLINK_NS, "href")) {
        removed.push("image");
        node.removeChild(el);
        continue;
      }
      if (name === "style") {
        const css = cleanCss(el.textContent ?? "");
        while (el.firstChild) el.removeChild(el.firstChild);
        el.appendChild(doc.createTextNode(css));
        continue;
      }
      walk(el);
    }
  };
  walk(doc);
  const out = new XMLSerializer().serializeToString(doc);
  return { bytes: new TextEncoder().encode(out), removed };
}

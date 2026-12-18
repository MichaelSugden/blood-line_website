import type { Me } from "@workspace/api-zod";
import { type ReactNode, useEffect } from "react";
import { Link, Redirect, Route, Switch, useLocation, useSearch } from "wouter";
import { markRouteChange, Screen, Shell } from "./components/layout";
import { Alert, Button, Spinner } from "./components/ui";
import { MeContext, useMeQuery } from "./lib/auth";
import { failureMessage } from "./lib/messages";
import { Account } from "./screens/account";
import { ForgotPassword, SignIn, TokenScreen } from "./screens/auth";
import { isContentType } from "./screens/content-config";
import { ContentEdit } from "./screens/content-edit";
import { ContentList } from "./screens/content-list";
import { Dashboard } from "./screens/dashboard";
import { MediaDetail, MediaLibrary } from "./screens/media";
import { PageEdit, PagesList } from "./screens/pages";
import { Redirects } from "./screens/redirects";
import { Settings } from "./screens/settings";
import { SubmissionDetail, Submissions } from "./screens/submissions";
import { AuditLog, Users } from "./screens/users";

export function Forbidden() {
  return (
    <Screen title="No access">
      <Alert variant="destructive">This screen is for Admins only. Your role does not allow it.</Alert>
      <p className="text-sm">
        <Link href="/">Go to the dashboard</Link>
      </p>
    </Screen>
  );
}

export function NotFound() {
  return (
    <Screen title="Page not found">
      <p className="text-sm">There is no admin screen at this address.</p>
      <p className="text-sm">
        <Link href="/">Go to the dashboard</Link>
      </p>
    </Screen>
  );
}

function AdminOnly({ me, children }: { me: Me; children: ReactNode }) {
  return me.role === "admin" ? <>{children}</> : <Forbidden />;
}

// After the first screen, every route change moves focus to the new screen's heading.
let firstRoute = true;
function RouteFocus() {
  const [location] = useLocation();
  useEffect(() => {
    if (firstRoute) firstRoute = false;
    else markRouteChange();
  }, [location]);
  return null;
}

const PUBLIC = ["/sign-in", "/forgot-password", "/accept-invite", "/reset"];

export function App() {
  const me = useMeQuery();
  const [location] = useLocation();
  const search = useSearch();
  const isPublic = PUBLIC.includes(location);

  if (me.isPending) {
    return (
      <main className="p-8">
        <Spinner />
      </main>
    );
  }
  if (me.isError) {
    return (
      <main className="mx-auto max-w-md space-y-4 p-8">
        <h1 className="text-xl font-semibold">Bloodline admin</h1>
        <Alert variant="destructive">{failureMessage(me.error)}</Alert>
        <Button onClick={() => me.refetch()}>Try again</Button>
      </main>
    );
  }
  if (isPublic) {
    return (
      <>
        <RouteFocus />
        <Switch>
          <Route path="/sign-in">{me.data ? <Redirect to="/" replace /> : <SignIn />}</Route>
          <Route path="/forgot-password">
            <ForgotPassword />
          </Route>
          <Route path="/accept-invite">
            <TokenScreen purpose="invite" />
          </Route>
          <Route path="/reset">
            <TokenScreen purpose="password_reset" />
          </Route>
        </Switch>
      </>
    );
  }
  if (!me.data) {
    const next = `${location}${search ? `?${search}` : ""}`;
    return <Redirect to={`/sign-in${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} replace />;
  }
  const user = me.data;
  return (
    <MeContext.Provider value={user}>
      <RouteFocus />
      <Shell me={user}>
        <Switch>
          <Route path="/">
            <Dashboard />
          </Route>
          <Route path="/account">
            <Account />
          </Route>
          <Route path="/content/:type">{(p) => (isContentType(p.type) ? <ContentList key={p.type} type={p.type} /> : <NotFound />)}</Route>
          <Route path="/content/:type/new">{(p) => (isContentType(p.type) ? <ContentEdit key={`${p.type}-new`} type={p.type} id={null} /> : <NotFound />)}</Route>
          <Route path="/content/:type/:id">{(p) => (isContentType(p.type) ? <ContentEdit key={p.id} type={p.type} id={p.id} /> : <NotFound />)}</Route>
          <Route path="/media">
            <MediaLibrary />
          </Route>
          <Route path="/media/:id">{(p) => <MediaDetail key={p.id} id={p.id} />}</Route>
          <Route path="/pages">
            <PagesList />
          </Route>
          <Route path="/pages/:key">{(p) => <PageEdit key={p.key} pageKey={p.key} />}</Route>
          <Route path="/redirects">
            <Redirects />
          </Route>
          <Route path="/settings">
            <AdminOnly me={user}>
              <Settings />
            </AdminOnly>
          </Route>
          <Route path="/submissions">
            <AdminOnly me={user}>
              <Submissions />
            </AdminOnly>
          </Route>
          <Route path="/submissions/:id">
            {(p) => (
              <AdminOnly me={user}>
                <SubmissionDetail key={p.id} id={p.id} />
              </AdminOnly>
            )}
          </Route>
          <Route path="/users">
            <AdminOnly me={user}>
              <Users />
            </AdminOnly>
          </Route>
          <Route path="/audit">
            <AdminOnly me={user}>
              <AuditLog />
            </AdminOnly>
          </Route>
          <Route>
            <NotFound />
          </Route>
        </Switch>
      </Shell>
    </MeContext.Provider>
  );
}

import type { TokenInfo } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ErrorSummary, Field, type FieldErrors } from "../components/form";
import { AuthFrame } from "../components/layout";
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, Input, Spinner } from "../components/ui";
import { ApiFailure, api } from "../lib/api";
import { failureMessage, fieldMessage } from "../lib/messages";
import { safeNext } from "../lib/utils";

export const PASSWORD_HINT = "At least 12 characters. Not your email address and not a common password.";

function AuthCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} | Bloodline admin`;
  }, [title]);
  return (
    <AuthFrame>
      <Card>
        <CardHeader>
          <h1 className="text-xl font-semibold">{title}</h1>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </AuthFrame>
  );
}


export function SignIn() {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(useSearch());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const login = useMutation({
    meta: { quiet401: true },
    mutationFn: () => api("POST", "/auth/login", { body: { email, password } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate(safeNext(params.get("next")), { replace: true });
    },
    onError: (e) => {
      setErrors({});
      setMessage(e instanceof ApiFailure && e.status === 401 ? "The email address or password is wrong, or the account is not active." : failureMessage(e));
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!email.trim()) errs.email = "Enter your email address.";
    if (!password) errs.password = "Enter your password.";
    setErrors(errs);
    setMessage(null);
    if (!Object.keys(errs).length) login.mutate();
  };
  return (
    <AuthCard title="Sign in">
      {params.get("ended") ? (
        <Alert className="mb-4" role="status">
          Your session has ended. Sign in again.
        </Alert>
      ) : null}
      {params.get("reset") ? (
        <Alert className="mb-4" variant="success" role="status">
          Your password is changed. Sign in with the new password.
        </Alert>
      ) : null}
      <ErrorSummary errors={errors} message={message} labels={(k) => (k === "email" ? "Email address" : "Password")} />
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field id="f-email" label="Email address" error={errors.email}>
          {(a) => <Input {...a} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field id="f-password" label="Password" error={errors.password}>
          {(a) => <Input {...a} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Button type="submit" className="w-full" disabled={login.isPending}>
          {login.isPending ? "Signing in..." : "Sign in"}
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
    </AuthCard>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sent, setSent] = useState(false);
  const statusRef = useRef<HTMLDivElement>(null);
  const request = useMutation({
    mutationFn: () => api("POST", "/auth/request-reset", { body: { email } }),
    onSuccess: () => setSent(true),
  });
  useEffect(() => {
    if (sent) statusRef.current?.focus();
  }, [sent]);
  return (
    <AuthCard title="Reset your password" description="Enter the email address of your account. If it exists, a reset link is sent to it.">
      {sent ? (
        <Alert ref={statusRef} tabIndex={-1} variant="success" role="status">
          If an account exists for this address, a reset link is on its way. The link works for one hour.
        </Alert>
      ) : (
        <>
          <ErrorSummary errors={errors} message={request.isError ? failureMessage(request.error) : null} labels={() => "Email address"} />
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.trim()) return setErrors({ email: "Enter your email address." });
              setErrors({});
              request.mutate();
            }}
          >
            <Field id="f-email" label="Email address" error={errors.email}>
              {(a) => <Input {...a} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <Button type="submit" className="w-full" disabled={request.isPending}>
              Send reset link
            </Button>
          </form>
        </>
      )}
      <p className="mt-4 text-sm">
        <Link href="/sign-in">Back to sign in</Link>
      </p>
    </AuthCard>
  );
}

// Accept an invitation (name and password) or set a new password from a reset link.
export function TokenScreen({ purpose }: { purpose: "invite" | "password_reset" }) {
  const token = new URLSearchParams(useSearch()).get("token") ?? "";
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const invite = purpose === "invite";
  const info = useQuery({
    queryKey: ["token", token],
    queryFn: () => api<TokenInfo>("GET", `/auth/token/${encodeURIComponent(token)}`),
    enabled: Boolean(token),
    retry: false,
  });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const submit = useMutation({
    mutationFn: () => (invite ? api("POST", "/auth/accept-invite", { body: { token, name, password } }) : api("POST", "/auth/reset-password", { body: { token, password } })),
    onSuccess: async () => {
      if (invite) {
        await qc.invalidateQueries({ queryKey: ["me"] });
        navigate("/", { replace: true });
      } else navigate("/sign-in?reset=1", { replace: true });
    },
    onError: (e) => {
      const f = e instanceof ApiFailure ? e.fields : {};
      setErrors(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fieldMessage(v)])));
      setMessage(e instanceof ApiFailure && e.code === "not_found" ? "This link is not valid or has expired. Ask an Admin for a new one." : failureMessage(e));
    },
  });
  const title = invite ? "Accept your invitation" : "Choose a new password";
  if (!token || info.isError) {
    return (
      <AuthCard title={title}>
        <Alert variant="destructive">This link is not valid or has expired. Ask an Admin for a new one.</Alert>
        <p className="mt-4 text-sm">
          <Link href="/sign-in">Go to sign in</Link>
        </p>
      </AuthCard>
    );
  }
  if (info.isPending) return <AuthCard title={title}><Spinner /></AuthCard>;
  if (info.data.purpose !== purpose) {
    return (
      <AuthCard title={title}>
        <Alert variant="destructive">This link is for a different step. Open the link exactly as you received it.</Alert>
      </AuthCard>
    );
  }
  const go = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (invite && !name.trim()) errs.name = "Enter your name.";
    if (password.length < 12) errs.password = "Use at least 12 characters.";
    else if (password !== confirm) errs.confirm = "The passwords do not match.";
    setErrors(errs);
    setMessage(null);
    if (!Object.keys(errs).length) submit.mutate();
  };
  const labels: Record<string, string> = { name: "Your name", password: "Password", confirm: "Repeat the password" };
  return (
    <AuthCard title={title} description={`For ${info.data.email}.`}>
      <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
      <form onSubmit={go} noValidate className="space-y-4">
        <input type="email" autoComplete="username" value={info.data.email} readOnly hidden />
        {invite ? (
          <Field id="f-name" label="Your name" hint="Shown to other admin users." error={errors.name}>
            {(a) => <Input {...a} autoComplete="name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}
          </Field>
        ) : null}
        <Field id="f-password" label="Password" hint={PASSWORD_HINT} error={errors.password}>
          {(a) => <Input {...a} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        <Field id="f-confirm" label="Repeat the password" error={errors.confirm}>
          {(a) => <Input {...a} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        </Field>
        <Button type="submit" className="w-full" disabled={submit.isPending}>
          {invite ? "Create my account" : "Save the new password"}
        </Button>
      </form>
    </AuthCard>
  );
}

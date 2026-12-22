"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import ConsominasLogo from "@/components/ConsominasLogo";

/** Quem abriu o aplicativo do Diario de Obra sem estar logado volta para ele; os demais seguem para a tela inicial, como sempre. */
function destinoAposLogin(): string {
  const volta = new URLSearchParams(window.location.search).get("callbackUrl") ?? "";
  try {
    const u = new URL(volta, window.location.origin);
    if (u.origin === window.location.origin && u.pathname === "/diario-obra-svpm") return u.pathname + u.search;
  } catch {
    // callbackUrl invalido: tela inicial
  }
  return "/";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });
    setLoading(false);
    if (res?.error) {
      setError(res.error === "CredentialsSignin" ? "E-mail ou senha inválidos." : res.error);
      return;
    }
    router.push(destinoAposLogin());
    router.refresh();
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden">
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-brand/15 blur-3xl" />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-sm rounded-2xl border border-gray-100 bg-white/90 p-8 shadow-xl backdrop-blur"
      >
        <div className="mb-6">
          <ConsominasLogo size={40} />
        </div>
        <p className="mb-6 text-sm text-gray-500">Gestão de Projetos e Rotinas</p>

        <label className="mb-1 block text-sm font-medium">E-mail</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mb-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
          placeholder="voce@consominas.com.br"
        />

        <div className="mb-1 flex items-center justify-between">
          <label className="block text-sm font-medium">Senha</label>
          <Link href="/esqueci-senha" className="text-xs font-medium text-brand-dark hover:underline">
            Esqueci minha senha
          </Link>
        </div>
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mb-4 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand focus:outline-none"
        />

        {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-brand py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60"
        >
          {loading ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </div>
  );
}

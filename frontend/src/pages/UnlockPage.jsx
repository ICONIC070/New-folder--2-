/** Unlock / Onboarding page — passcode gate */
import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { api, tokenStore } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { Lock, ArrowRight } from "@phosphor-icons/react";
import { toast } from "sonner";

const BG_URL =
  "https://images.unsplash.com/photo-1632405862117-236585cfb757?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2ODh8MHwxfHNlYXJjaHwxfHxtb2Rlcm4lMjBhdXRvJTIwd29ya3Nob3AlMjBpbnRlcmlvcnxlbnwwfHx8fDE3ODE0OTg2NjB8MA&ixlib=rb-4.1.0&q=85";

export default function UnlockPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const [state, setState] = useState(null);
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.state().then(setState).catch(() => setState({ passcode_set: true, shop_name: "Director" }));
  }, []);

  const isOnboarding = state && !state.passcode_set;

  const submit = async () => {
    if (!pass || pass.length < 4) {
      toast.error("Passcode must be at least 4 characters");
      return;
    }
    setBusy(true);
    try {
      let res;
      if (isOnboarding) res = await api.setPasscode(pass);
      else res = await api.login(pass);
      tokenStore.set(res.token);
      toast.success(isOnboarding ? "Shop locked in — welcome" : "Unlocked");
      const dest = loc.state?.from || "/front-desk";
      nav(dest, { replace: true });
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not unlock");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid={TID.unlock.container}
      className="relative flex min-h-screen w-full items-center justify-center bg-background"
    >
      {/* Background image w/ dark overlay */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-25"
        style={{ backgroundImage: `url(${BG_URL})` }}
      />
      <div className="absolute inset-0 bg-grid opacity-20" />
      <div className="absolute inset-0 bg-gradient-to-br from-background via-background/70 to-background" />

      <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 gap-12 px-6 md:grid-cols-[1.2fr_1fr] md:gap-16">
        {/* Brand panel */}
        <div className="flex flex-col justify-center">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-primary text-primary-foreground">
              <span className="font-heading text-lg font-black leading-none">D</span>
            </div>
            <div>
              <div className="font-heading text-xl font-black tracking-tight">
                {state?.shop_name || "DIRECTOR"}
              </div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                Auto-shop operating system · v3.0
              </div>
            </div>
          </div>
          <h1 className="font-heading text-5xl font-black leading-[0.95] tracking-tight md:text-6xl">
            Run the shop.<br />
            <span className="text-primary">Not the software.</span>
          </h1>
          <p className="mt-6 max-w-md text-sm text-muted-foreground">
            Customers, vehicles, invoices, parts and payments — one keyboard-first surface built for
            the bay floor and the front desk. With AI repair notes, VIN decoding and predictive
            maintenance baked in.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            <span className="border border-border px-2 py-1">Ctrl + K  ·  Command palette</span>
            <span className="border border-border px-2 py-1">VIN decode  ·  NHTSA</span>
            <span className="border border-border px-2 py-1">HST · Canada</span>
          </div>
        </div>

        {/* Passcode card */}
        <div className="panel relative overflow-hidden p-8">
          <div className="absolute right-4 top-4 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            {isOnboarding ? "01 · Setup" : "01 · Unlock"}
          </div>
          <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-secondary">
            <Lock size={18} weight="bold" className="text-primary" />
          </div>
          <h2 className="font-heading text-xl font-bold tracking-tight">
            {isOnboarding ? "Set your shop passcode" : "Enter shop passcode"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {isOnboarding
              ? "Pick a passcode every staff member can remember. You can change it anytime in Settings."
              : "All devices on the shop network share the same passcode."}
          </p>

          <div className="mt-6 space-y-3">
            <label className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              Passcode
            </label>
            <input
              data-testid={TID.unlock.passcode}
              type="password"
              autoFocus
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
              }}
              placeholder={isOnboarding ? "Choose 4+ characters" : "••••••"}
              className="input-flat h-12 text-lg tracking-[0.5em]"
            />
            <button
              type="button"
              onClick={submit}
              disabled={busy}
              data-testid={isOnboarding ? TID.unlock.setBtn : TID.unlock.submit}
              className="group flex w-full items-center justify-center gap-2 rounded-sm border border-primary/70 bg-primary px-4 py-3 text-sm font-bold uppercase tracking-widest text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-50"
            >
              {busy ? "Working…" : isOnboarding ? "Lock in & enter" : "Unlock shop"}
              <ArrowRight size={16} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
            </button>
            <div className="mt-4 text-center font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              <kbd className="kbd">ENTER</kbd> to continue
            </div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-4 left-0 right-0 z-10 text-center font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground/60">
        Director  ·  Single shop edition  ·  Made for the bay floor
      </div>
    </div>
  );
}

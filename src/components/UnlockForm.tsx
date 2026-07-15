"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";

export default function UnlockForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!code.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (data.ok) {
        router.push(nextPath);
        router.refresh();
      } else {
        setError(data.error || "Fel kod. Kontrollera stavning eller kontakta den du köpte åtkomst av.");
      }
    } catch {
      setError("Något gick fel. Försök igen.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-6 bg-[radial-gradient(circle_at_15%_0%,#F4EFE1_0%,#EDE7D9_45%,#E4DCC8_100%)]">
      <div className="w-full max-w-[500px] bg-paper rounded-md relative shadow-[0_24px_60px_-12px_rgba(26,26,26,0.22),0_2px_6px_rgba(26,26,26,0.08),inset_0_0_0_1px_rgba(192,57,43,0.06)] px-6 py-9 pl-[60px] fade-up">
        <div className="absolute top-0 bottom-0 left-[26px] w-[1.5px] bg-accent/30" />
        <div className="text-[11px] tracking-[0.14em] text-accent font-bold mb-2.5">LÅST INNEHÅLL</div>
        <div className="flex items-center gap-2.5 mb-1">
          <BookOpen size={28} color="#C0392B" strokeWidth={1.4} />
          <h1 className="font-display text-[40px] font-bold text-ink leading-none">Ange din kod</h1>
        </div>
        <p className="text-[13.5px] text-muted leading-relaxed mb-4 mt-2">
          Skriv in koden du fick när du köpte åtkomst till Synonymträning.
        </p>
        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Ange kod"
          autoComplete="off"
          autoCapitalize="characters"
          className="w-full px-3.5 py-3 text-[15px] font-bold tracking-[0.08em] border-[1.5px] border-ink/20 rounded bg-white text-ink outline-none focus:border-accent"
        />
        {error && <p className="text-accent text-xs mt-2">{error}</p>}
        <button
          onClick={submit}
          disabled={submitting}
          className="opt-btn mt-4 bg-ink text-paper px-6 py-3 rounded text-[13px] font-bold tracking-[0.03em] shadow-[0_3px_0_#C0392B] disabled:opacity-60"
        >
          {submitting ? "Kontrollerar…" : "Lås upp"}
        </button>
      </div>
    </div>
  );
}

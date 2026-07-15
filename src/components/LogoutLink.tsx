"use client";

export default function LogoutLink() {
  const logout = async () => {
    await fetch("/api/logout", { method: "POST" });
    window.location.href = "/unlock";
  };

  return (
    <button
      onClick={logout}
      className="fixed bottom-3 right-3 text-[10px] font-bold tracking-wide text-muted/70 hover:text-accent bg-paper/80 px-2.5 py-1.5 rounded border border-ink/10"
    >
      Logga ut
    </button>
  );
}

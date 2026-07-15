import UnlockForm from "@/components/UnlockForm";

export default function UnlockPage({
  searchParams,
}: {
  searchParams: { next?: string };
}) {
  return <UnlockForm nextPath={searchParams?.next || "/game"} />;
}

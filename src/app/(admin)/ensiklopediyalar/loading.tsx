import { Skeleton, TableSkeleton } from "@/components/ui/feedback";

export default function EncyclopediasLoading() {
  return <div aria-busy="true" aria-label="Yuklanmoqda"><Skeleton className="mb-2 h-9 w-64" /><Skeleton className="mb-6 h-4 w-96 max-w-full" /><TableSkeleton rows={8} /></div>;
}

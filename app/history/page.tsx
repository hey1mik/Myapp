// Screen 3: 적중 기록
import { HistoryView } from "@/components/HistoryView";
import { getAllRecords, getBaselines } from "@/lib/store/queries";
import { buildHistory } from "@/lib/view/history";

export default async function HistoryPage() {
  const [records, baselines] = await Promise.all([getAllRecords(), getBaselines()]);
  const days = buildHistory(records, baselines);

  if (days.length === 0) {
    return (
      <p className="rounded border border-gray-200 px-4 py-10 text-center text-gray-600">
        아직 판정된 기록이 없습니다. 첫 추천 다음 날부터 기록됩니다.
      </p>
    );
  }
  return <HistoryView days={days} />;
}

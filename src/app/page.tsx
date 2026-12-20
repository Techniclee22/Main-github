import { DocReader } from "@/components/DocReader";
import { ReaderErrorBoundary } from "@/components/ReaderErrorBoundary";

export default function Home() {
  return (
    <ReaderErrorBoundary>
      <DocReader />
    </ReaderErrorBoundary>
  );
}

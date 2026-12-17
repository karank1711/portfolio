import { Button } from '@/components/common/Button.jsx';
import { Container } from '@/components/common/Container.jsx';
import { Skeleton, StateMessage } from '@/components/common/StateMessage.jsx';
import { usePortfolio } from '@/context/PortfolioContext.jsx';

function HeroSkeleton() {
  return (
    <Container className="py-12 md:py-20">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3.5 sm:gap-8 md:gap-12 lg:gap-16">
        <div className="min-w-0">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-3 h-12 w-3/4 sm:h-16" />
          <Skeleton className="mt-4 h-7 w-1/2" />
          <Skeleton className="mt-5 h-20 max-w-xl" />
          <div className="mt-6 flex gap-2">
            <Skeleton className="h-10 w-28 rounded-full" />
            <Skeleton className="h-10 w-28 rounded-full" />
          </div>
        </div>
        <Skeleton className="aspect-square w-[105px] shrink-0 rounded-[1.2rem] min-[360px]:w-[118px] sm:w-[220px] md:w-[280px] lg:w-[330px]" />
      </div>
    </Container>
  );
}

export function PortfolioGate({ children, fallback = null }) {
  const { status, data, error, reload } = usePortfolio();

  // Prefer rendering available data immediately (cached or fresh).
  if (data) return children(data);

  if (status === 'error') {
    return (
      <div className="px-5 py-24">
        <StateMessage
          title="The portfolio could not be loaded"
          body={error}
          action={<Button onClick={reload}>Try again</Button>}
        />
      </div>
    );
  }

  // First visit with no cache: show a layout-shaped skeleton, not a blank page.
  return fallback || <HeroSkeleton />;
}

import { lazy, Suspense } from 'react';
import { Hero } from '@/components/hero/Hero.jsx';
import { Skeleton } from '@/components/common/StateMessage.jsx';
import { Section } from '@/components/common/Container.jsx';
import { PortfolioGate } from '@/pages/PortfolioGate.jsx';

const HomeBelowFold = lazy(() => import('@/pages/HomeBelowFold.jsx'));

function BelowFoldFallback() {
  return (
    <Section aria-hidden>
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-4 h-10 w-48" />
      <Skeleton className="mt-6 h-28 max-w-2xl" />
      <Skeleton className="mt-8 h-40 w-full" />
    </Section>
  );
}

export function HomePage() {
  return (
    <PortfolioGate>
      {(data) => (
        <>
          <Hero profile={data.profile} about={data.about} socialLinks={data.socialLinks || []} resume={data.resume} />
          <Suspense fallback={<BelowFoldFallback />}>
            <HomeBelowFold data={data} />
          </Suspense>
        </>
      )}
    </PortfolioGate>
  );
}

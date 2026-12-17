import { lazy, Suspense } from 'react';
import { About } from '@/components/about/About.jsx';
import { Achievements } from '@/components/achievements/Achievements.jsx';
import { Education } from '@/components/education/Education.jsx';
import { Experience } from '@/components/experience/Experience.jsx';
import { Projects } from '@/components/projects/Projects.jsx';
import { Skills } from '@/components/skills/Skills.jsx';
import { DeferredMount } from '@/components/common/DeferredMount.jsx';
import { Skeleton } from '@/components/common/StateMessage.jsx';
import { Section } from '@/components/common/Container.jsx';

/** Contact pulls framer-motion; keep it out of the essential below-fold chunk. */
const Contact = lazy(() => import('@/components/contact/Contact.jsx').then((m) => ({ default: m.Contact })));

function ContactFallback() {
  return (
    <Section id="contact" aria-hidden>
      <Skeleton className="h-8 w-40" />
      <Skeleton className="mt-4 h-48 w-full max-w-xl" />
    </Section>
  );
}

/** Essential below-the-fold home content (no framer-motion). */
export default function HomeBelowFold({ data }) {
  return (
    <>
      <About about={data.about} profile={data.profile} resume={data.resume} />
      <Skills skills={data.skills || []} />
      <Experience items={data.experiences || []} />
      <Education items={data.education || []} />
      <Projects projects={data.projects || []} showViewAll />
      <Achievements items={data.achievements || []} />
      <DeferredMount fallback={<ContactFallback />}>
        <Suspense fallback={<ContactFallback />}>
          <Contact profile={data.profile} socialLinks={data.socialLinks || []} />
        </Suspense>
      </DeferredMount>
    </>
  );
}

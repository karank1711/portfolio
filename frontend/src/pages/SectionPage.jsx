import { lazy, Suspense, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { usePortfolio } from '@/context/PortfolioContext.jsx';
import { PortfolioGate } from '@/pages/PortfolioGate.jsx';
import { Skeleton } from '@/components/common/StateMessage.jsx';
import { prefetchAbout } from '@/utils/prefetch.js';

const About = lazy(() => import('@/components/about/About.jsx').then((m) => ({ default: m.About })));
const Skills = lazy(() => import('@/components/skills/Skills.jsx').then((m) => ({ default: m.Skills })));
const Experience = lazy(() => import('@/components/experience/Experience.jsx').then((m) => ({ default: m.Experience })));
const Education = lazy(() => import('@/components/education/Education.jsx').then((m) => ({ default: m.Education })));
const Projects = lazy(() => import('@/components/projects/Projects.jsx').then((m) => ({ default: m.Projects })));
const Achievements = lazy(() => import('@/components/achievements/Achievements.jsx').then((m) => ({ default: m.Achievements })));
const Contact = lazy(() => import('@/components/contact/Contact.jsx').then((m) => ({ default: m.Contact })));

const PAGES = {
  about: {
    title: 'About',
    Component: About,
    props: (data) => ({ about: data.about, profile: data.profile, resume: data.resume }),
  },
  skills: {
    title: 'Skills',
    Component: Skills,
    props: (data) => ({ skills: data.skills || [] }),
  },
  experience: {
    title: 'Experience',
    Component: Experience,
    props: (data) => ({ items: data.experiences || [] }),
  },
  education: {
    title: 'Education',
    Component: Education,
    props: (data) => ({ items: data.education || [] }),
  },
  projects: {
    title: 'Projects',
    Component: Projects,
    props: (data) => ({ projects: data.projects || [] }),
  },
  achievements: {
    title: 'Achievements',
    Component: Achievements,
    props: (data) => ({ items: data.achievements || [] }),
  },
  contact: {
    title: 'Contact',
    Component: Contact,
    props: (data) => ({ profile: data.profile, socialLinks: data.socialLinks || [] }),
  },
};

function SectionFallback() {
  return (
    <div className="mx-auto max-w-page px-5 py-16">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-4 h-10 w-56" />
      <Skeleton className="mt-8 h-40 max-w-2xl" />
    </div>
  );
}

export default function SectionPage({ name }) {
  const page = PAGES[name];
  const { data } = usePortfolio();
  const person = data?.profile?.fullName;

  useEffect(() => {
    // Warm the About chunk after other sections mount so Home → About feels instant.
    if (name !== 'about') prefetchAbout();
  }, [name]);

  if (!page) return null;

  const { Component, title, props } = page;

  return (
    <PortfolioGate fallback={<SectionFallback />}>
      {(portfolio) => (
        <>
          <Helmet>
            <title>{person ? `${title} · ${person}` : title}</title>
          </Helmet>
          <Suspense fallback={<SectionFallback />}>
            <Component {...props(portfolio)} />
          </Suspense>
        </>
      )}
    </PortfolioGate>
  );
}

export { SectionPage };

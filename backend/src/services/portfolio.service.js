import { getAbout } from './about.service.js';
import { listAchievements } from './achievement.service.js';
import { listEducation } from './education.service.js';
import { listExperiences } from './experience.service.js';
import { getProfile } from './profile.service.js';
import { listProjects } from './project.service.js';
import { getResume } from './resume.service.js';
import { listSkills } from './skill.service.js';
import { listSocialLinks } from './social.service.js';
import { publishPortfolioBootstrap } from './bootstrap.service.js';

let cachedPortfolio = null;
let cachedPortfolioTime = 0;
let cacheGeneration = 0;
let refreshInflight = null;
let refreshQueued = false;
const CACHE_TTL_MS = 60 * 1000;

function scheduleBootstrapPublish(portfolio) {
  // Fire-and-forget CDN snapshot so admin updates invalidate first-paint data.
  Promise.resolve()
    .then(() => publishPortfolioBootstrap(portfolio))
    .catch((error) => console.error('Bootstrap publish scheduling failed:', error.message || error));
}

function startPortfolioRefresh() {
  refreshInflight = getPublicPortfolio({ force: true })
    .catch((error) => console.error('Bootstrap refresh after invalidate failed:', error.message || error))
    .finally(() => {
      refreshInflight = null;
      if (refreshQueued) {
        refreshQueued = false;
        startPortfolioRefresh();
      }
    });
}

export function invalidatePortfolioCache() {
  cachedPortfolio = null;
  cachedPortfolioTime = 0;
  cacheGeneration += 1;
  // Rebuild snapshot after writes so CDN bootstrap does not stay stale.
  // If a refresh is already running, queue another pass so the latest write wins.
  if (refreshInflight) {
    refreshQueued = true;
    return;
  }
  startPortfolioRefresh();
}

export async function getPublicPortfolio({ force = false } = {}) {
  const now = Date.now();
  if (!force && cachedPortfolio && now - cachedPortfolioTime < CACHE_TTL_MS) {
    return cachedPortfolio;
  }

  const generation = cacheGeneration;
  const [profile, about, skills, experiences, education, projects, achievements, socialLinks, resume] = await Promise.all([
    getProfile(),
    getAbout(),
    listSkills({ all: false }),
    listExperiences({ all: false }),
    listEducation({ all: false }),
    listProjects({ all: false }),
    listAchievements({ all: false }),
    listSocialLinks({ all: false }),
    getResume(),
  ]);

  const result = { profile, about, skills, experiences, education, projects, achievements, socialLinks, resume };
  // Ignore stale reads that finished after a newer admin write invalidated the cache.
  if (generation !== cacheGeneration) {
    if (cachedPortfolio) return cachedPortfolio;
    return getPublicPortfolio({ force: true });
  }
  cachedPortfolio = result;
  cachedPortfolioTime = Date.now();
  scheduleBootstrapPublish(result);
  return result;
}

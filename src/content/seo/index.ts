import type { SEOContentPage } from './types';
import { learnHubPage } from './learn';
import { flutterGuidePage } from './flutter';
import { dartGuidePage } from './dart';
import { rustGuidePage } from './rust';
import { conceptsGuidePage } from './concepts';
import { roadmapsPage } from './roadmaps';
import { projectsPage } from './projects';
import { resourcesPage } from './resources';

export type {
  BreadcrumbItem,
  CodeExample,
  ContentSection,
  ContentTable,
  InternalLink,
  SEOContentPage,
  SEOFAQItem,
  SEOSchemaType,
} from './types';

export const SEO_CONTENT_PAGES: SEOContentPage[] = [
  learnHubPage,
  flutterGuidePage,
  dartGuidePage,
  rustGuidePage,
  conceptsGuidePage,
  roadmapsPage,
  projectsPage,
  resourcesPage,
];

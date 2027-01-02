import { EventLogViewerPage } from "@frontend/components/pages/event-log-viewer/EventLogViewerPage";
import {
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/solid-router";
import { z } from "zod";

import { Layout } from "./components/Layout";
import { UserTabSchema } from "./lib/user-tab";
import { AccessPage } from "./pages/AccessPage";
import { AuditLogPage } from "./pages/AuditLogPage";
import { ConfigurationPage } from "./pages/ConfigurationPage";
import { DeployPage } from "./pages/DeployPage";
import { ErrorsPage } from "./pages/ErrorsPage";
import { HomePage } from "./pages/HomePage";
import { LinksPage } from "./pages/LinksPage";
import { PanicPage } from "./pages/PanicPage";
import { PsasPage } from "./pages/PsasPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ReportsPage } from "./pages/ReportsPage";
import { ResultPage } from "./pages/ResultPage";
import { UserPage } from "./pages/UserPage";
import { UsersPage } from "./pages/UsersPage";

const rootRoute = createRootRoute();
const layoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "layout",
  component: Layout,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  component: RegisterPage,
});
const indexRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/",
  component: HomePage,
});
const usersRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/users",
  component: UsersPage,
});
const userRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/users/$uid",
  validateSearch: z.object({ tab: UserTabSchema.optional() }),
  component: UserPage,
});
const resultRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/users/$uid/results/$resultId",
  component: ResultPage,
});
const reportsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/reports",
  component: ReportsPage,
});
const psasRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/psas",
  component: PsasPage,
});
const linksRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/links",
  component: LinksPage,
});
const errorsRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/errors",
  component: ErrorsPage,
});
const configurationRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/configuration",
  component: ConfigurationPage,
});
const panicRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/panic",
  component: PanicPage,
});
const deployRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/deploy",
  component: DeployPage,
});
const eventLogViewerRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/event-log-viewer",
  component: EventLogViewerPage,
});
const auditLogRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/audit-log",
  component: AuditLogPage,
});
const accessRoute = createRoute({
  getParentRoute: () => layoutRoute,
  path: "/access",
  component: AccessPage,
});

// named, because inline routes lose the types of their params
const routeTree = rootRoute.addChildren([
  registerRoute,
  layoutRoute.addChildren([
    indexRoute,
    usersRoute,
    userRoute,
    resultRoute,
    reportsRoute,
    psasRoute,
    linksRoute,
    errorsRoute,
    configurationRoute,
    panicRoute,
    deployRoute,
    eventLogViewerRoute,
    auditLogRoute,
    accessRoute,
  ]),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/solid-router" {
  // oxlint-disable-next-line consistent-type-definitions has to be merged
  interface Register {
    router: typeof router;
  }
}

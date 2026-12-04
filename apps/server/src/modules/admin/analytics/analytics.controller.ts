import { Elysia } from "elysia";
import { Permissions } from "@rbac";
import { adminModuleGuard } from "../admin-rbac.plugin";
import { analyticsService } from "./analytics.service";

export const adminAnalyticsController = new Elysia({ prefix: "/admin/analytics" })
  .use(adminModuleGuard(Permissions.AdminMetadataRead))
  .get("/overview", ({ set }) => {
    set.headers["Cache-Control"] = "private, no-store";
    return analyticsService.overview();
  });

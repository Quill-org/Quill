import { createSavedCollectionHandlers } from "@/server/lib/engagement-route-handlers";

export const { GET, POST, DELETE } = createSavedCollectionHandlers("bookmark");

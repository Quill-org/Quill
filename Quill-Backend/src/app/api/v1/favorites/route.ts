import { createSavedCollectionHandlers } from "@/lib/engagement-route-handlers";

export const { GET, POST, DELETE } = createSavedCollectionHandlers("favorite");

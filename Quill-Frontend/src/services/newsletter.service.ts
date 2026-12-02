import type {
  NewsletterSubscriptionInput,
  NewsletterSubscriptionResult,
} from "@/types/service";
import { getContentProvider } from "./providers";

export async function subscribeNewsletter(
  payload: NewsletterSubscriptionInput
): Promise<NewsletterSubscriptionResult> {
  return getContentProvider().subscribeNewsletter(payload);
}

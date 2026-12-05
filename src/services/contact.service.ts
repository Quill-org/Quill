import type {
  ContactSubmissionInput,
  ContactSubmissionResult,
} from "@/types/service";
import { getContentProvider } from "./providers";

export async function submitContactMessage(
  payload: ContactSubmissionInput
): Promise<ContactSubmissionResult> {
  return getContentProvider().submitContactMessage(payload);
}

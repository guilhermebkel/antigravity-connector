import type { OpenAiErrorCode } from "@antigravity-connector/protocol";
import { ImageInvalidError, ImageNotProducedError, ImageQuotaError, ImageTimeoutError, MediaUploadError, RemoteImageError } from "@antigravity-connector/core";
import { JobNotFoundError } from "@antigravity-connector/mcp/Errors/JobNotFoundError.ts";

export class McpErrorUtil {
  static readonly UNKNOWN_TEXT
    = "The call did not run because of an unexpected error. What to do: check the container logs, then retry.";

  static readonly CODE_TO_TEXT: Readonly<Partial<Record<OpenAiErrorCode, string>>> = {
    agy_session_required: "The call did not run: agy is not logged in. What to do: call check_auth for a login link, then set_auth with the code, then retry.",
    queue_timeout: "The call did not run: it waited too long in the agy queue. What to do: retry in a moment.",
    agy_timeout: "The call was stopped: agy did not finish in time. What to do: retry with a narrower query.",
    agy_failed: "The call failed: agy could not answer. What to do: check the container logs, then retry.",
    image_not_produced: "The call did not produce an image: agy finished without a PNG file. What to do: retry, or describe the picture in more detail.",
    image_invalid: "The call did not return an image: agy wrote a file that could not be used. What to do: retry.",
  };

  // Why: these errors carry their own message, which names the limit or the models the caller can pick from, so it is quoted.
  static readonly CODE_TO_ADVICE_FOR_OWN_MESSAGE: Readonly<Partial<Record<OpenAiErrorCode, string>>> = {
    daily_limit_reached: "What to do: use the answer you already have, or wait for the reset.",
    model_not_found: "What to do: use the answer you already have, or wait for the reset.",
    model_unavailable: "What to do: call the tool again with one of the models named in the message.",
  };

  static describe(error: unknown): string {
    if (error instanceof JobNotFoundError) {
      return JobNotFoundError.MESSAGE;
    }
    if (error instanceof RemoteImageError || error instanceof MediaUploadError) {
      return `The call did not run: ${error.message}`;
    }
    if (error instanceof ImageQuotaError) {
      return error.message;
    }
    if (error instanceof ImageNotProducedError && error.reason !== undefined) {
      return `The call did not produce an image: agy answered instead of writing a PNG: ${error.reason}. What to do: follow the reason, or retry later.`;
    }
    if (error instanceof ImageInvalidError) {
      return `The call did not return an image: ${error.reason}. What to do: retry, or send a smaller picture if the file is too large.`;
    }
    if (error instanceof ImageTimeoutError) {
      const activity = error.describeActivity();
      const detail = activity === undefined ? "" : ` (${activity})`;
      return `The call was stopped: agy did not make the image in time${detail}. The image model may be slow or out of quota. What to do: retry later.`;
    }
    const code = McpErrorUtil.readCode(error);
    if (code === undefined) {
      return McpErrorUtil.UNKNOWN_TEXT;
    }
    const advice = McpErrorUtil.CODE_TO_ADVICE_FOR_OWN_MESSAGE[code];
    if (advice !== undefined && error instanceof Error) {
      return `The call did not run: ${McpErrorUtil.endSentence(error.message)} ${advice}`;
    }
    return McpErrorUtil.CODE_TO_TEXT[code] ?? McpErrorUtil.UNKNOWN_TEXT;
  }

  static endSentence(text: string): string {
    return text.endsWith(".") ? text : `${text}.`;
  }

  static readCode(error: unknown): OpenAiErrorCode | undefined {
    if (!(error instanceof Error) || !("code" in error) || typeof error.code !== "string") {
      return undefined;
    }
    return McpErrorUtil.isKnownCode(error.code) ? error.code : undefined;
  }

  static isKnownCode(code: string): code is OpenAiErrorCode {
    const hasText = Object.hasOwn(McpErrorUtil.CODE_TO_TEXT, code);
    return hasText || Object.hasOwn(McpErrorUtil.CODE_TO_ADVICE_FOR_OWN_MESSAGE, code);
  }
}

import type { GeneratedCouplet } from "#shared/types";
import { readCouplet } from "~/utils/couplet";

export function useCoupletGenerator() {
  const request = shallowRef<AbortController>();
  const generating = computed(() => !!request.value);

  function cancel() {
    request.value?.abort();
  }

  async function generateCouplet(prompt: string) {
    if (request.value) return;
    const controller = new AbortController();
    request.value = controller;
    // ofetch doesn't start its timeout when a caller supplies a signal.
    const timeout = window.setTimeout(() => controller.abort("timeout"), 45000);
    try {
      const data = await $fetch<GeneratedCouplet>("/api/generate", {
        query: { prompt },
        retry: 0,
        signal: controller.signal,
      });
      const result = readCouplet(data);
      if (!result || Array.from(result.upperLine).length !== Array.from(result.lowerLine).length) {
        throw new Error("Invalid couplet");
      }
      if (!controller.signal.aborted) return result;
    } catch (error) {
      if (!controller.signal.aborted || controller.signal.reason === "timeout") throw error;
    } finally {
      window.clearTimeout(timeout);
      request.value = undefined;
    }
  }

  onScopeDispose(cancel);
  return { generateCouplet, generating, cancel };
}

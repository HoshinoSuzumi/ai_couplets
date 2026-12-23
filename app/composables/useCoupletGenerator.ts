import type { GeneratedCouplet } from "#shared/types";

export const useCoupletGenerator = () => {
  return {
    generateCouplet: async (options: {
      prompt: string;
    }): Promise<GeneratedCouplet> => {
      return await $fetch<GeneratedCouplet>("/api/generate", {
        query: options,
      });
    },
  };
};

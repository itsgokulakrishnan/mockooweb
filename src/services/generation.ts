import type { GenerationJob } from '../data/dashboard';
// Replace this adapter with the authenticated PSD rendering API when available.
export interface GenerationRequest { name: string; template: string; artworkNames: string[] }
export const generationService = {
 async enqueue(request: GenerationRequest): Promise<GenerationJob> {
  return { id: crypto.randomUUID(), name: request.name, template: request.template, count: request.artworkNames.length, status: 'Queued', time: 'Just now' };
 }
};

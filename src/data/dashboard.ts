export type Mockup = { id: string; name: string; project: string; time: string; kind: 'shirt' | 'tote' | 'poster' | 'mug'; color: string };
export type GenerationJob = { id: string; name: string; template: string; count: number; status: 'Completed' | 'Processing' | 'Queued'; time: string };
export const mockups: Mockup[] = [
  { id: '1', name: 'Everyday essentials', project: 'Summer collection', time: '12 min ago', kind: 'shirt', color: '#e9e8e4' },
  { id: '2', name: 'Carry a little sunshine', project: 'Lifestyle collection', time: '38 min ago', kind: 'tote', color: '#e8e6dc' },
  { id: '3', name: 'Less, but better', project: 'Studio prints', time: '1 hour ago', kind: 'poster', color: '#e9e5df' },
  { id: '4', name: 'A good day starts here', project: 'Everyday objects', time: '2 hours ago', kind: 'mug', color: '#e4e8e6' },
];
export const templates = [
 { name: 'Classic oversized tee', category: 'Apparel', kind: 'shirt' as const, slots: 2, color: '#e9e8e4' },
 { name: 'Everyday canvas tote', category: 'Accessories', kind: 'tote' as const, slots: 1, color: '#e8e6dc' },
 { name: 'Minimal gallery frame', category: 'Wall art', kind: 'poster' as const, slots: 1, color: '#e9e5df' },
];
export const initialJobs: GenerationJob[] = [
 { id: 'job-1', name: 'Summer collection', template: 'Classic oversized tee', count: 24, status: 'Processing', time: 'Just now' },
 { id: 'job-2', name: 'New arrivals · Shopify', template: 'Everyday canvas tote', count: 12, status: 'Queued', time: '2 min ago' },
 { id: 'job-3', name: 'Studio prints', template: 'Minimal gallery frame', count: 8, status: 'Completed', time: '1 hour ago' },
 { id: 'job-4', name: 'Everyday objects', template: 'Ceramic coffee mug', count: 6, status: 'Completed', time: '2 hours ago' },
];

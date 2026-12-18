import type { Category, LibraryTemplate, TemplateStatus } from './types';
const entries: [string, Category, number, number, number, number, TemplateStatus][] = [
 ['Soft light living room', 'Living Room', 4500, 3000, 42.8, 1, 'Ready'],
 ['The quiet corner', 'Bedroom', 3000, 4000, 38.2, 1, 'Ready'],
 ['A space to create', 'Office', 4000, 3000, 56.4, 2, 'Ready'],
 ['Collected moments', 'Gallery Wall', 5000, 3500, 78.6, 3, 'Ready'],
 ['Natural canvas study', 'Canvas', 3600, 3600, 29.5, 1, 'Configuration Required'],
 ['Everyday essentials', 'Product Display', 4000, 4000, 45.1, 1, 'Ready'],
 ['Warm minimal living', 'Living Room', 4500, 3000, 62.3, 2, 'Ready'],
 ['Sunday morning', 'Bedroom', 3000, 4000, 34.7, 1, 'Configuration Required'],
 ['Gallery in neutrals', 'Gallery Wall', 4800, 3200, 86.2, 0, 'Failed'],
];
export const sampleTemplates: LibraryTemplate[] = entries.map(([name, category, width, height, size, count, status], i) => ({
 id: `sample-${i+1}`, name, category, width, height, fileSize: Math.round(size * 1024 * 1024),
 fileName: `${name.toLowerCase().replaceAll(' ', '-')}.psd`, status,
 smartObjectCount: status === 'Failed' ? null : count, smartObjects: [],
 detection: status === 'Failed' ? 'failed' : 'complete', matchingRules: [],
 createdAt: new Date(Date.UTC(2026, 11, 18-i, 9)).toISOString(), updatedAt: new Date(Date.UTC(2026, 11, 18-i, 9)).toISOString(),
 scene: i, sample: true, frameType:i===4?'Canvas':i===5?'Frameless':i===2?'Metal':'Wood', ...(status === 'Failed' ? {error:'The sample PSD could not be processed. Its embedded smart object references are missing.'}:{}),
}));

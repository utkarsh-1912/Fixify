import { analyseLatency } from './latencyEngine';

self.onmessage = (e) => self.postMessage(analyseLatency(e.data));

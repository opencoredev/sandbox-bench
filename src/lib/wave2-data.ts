import raw from "@/data/wave2-benchmarks.json";

import { parseWave2 } from "@/lib/wave2";

/**
 * Wave-2 live benchmark suites, parsed and validated once at module load so a
 * malformed or unregistered-provider file stops the build immediately.
 */
export const wave2 = parseWave2(raw);

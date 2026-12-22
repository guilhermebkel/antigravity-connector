export type AgyModel = {
  id: string;
  label: string;
};

export interface AgyModelListPort { list(timeoutMs: number): Promise<AgyModel[]> }

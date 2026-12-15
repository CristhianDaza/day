import { identity } from './records';
export type Issue = {
  number: number;
  title: string;
  state: 'open' | 'closed';
  type: 'PR' | 'Issue';
  updated: string;
};
export type GitPage = { repo: string; rows: Issue[]; more: boolean };
export type Summary = { summary: string; actions: string[] };
export async function callService<T>(input: Record<string, unknown>) {
  const token = await identity();
  const response = await fetch('/.netlify/functions/daily', {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(input),
  });
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Abre Daily con Netlify Functions disponible.');
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'No se pudo completar la consulta.');
  return result as T;
}

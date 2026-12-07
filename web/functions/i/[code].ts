import { cardUrl, LIST_YEAR, page, rest, type Env } from '../../preview/preview';

export const onRequestGet: PagesFunction<Env> = ({ request, env, params }) =>
  page(request, env, async () => {
    const code = String(params.code).slice(0, 16);
    const [row] = await rest<{ handle: string }[]>(env, 'rpc/invite_preview', {
      method: 'POST',
      body: JSON.stringify({ p_code: code, p_year: LIST_YEAR }),
    });
    if (!row) return null;
    const [member] = await rest<{ id: string }[]>(env, `profiles?handle=eq.${encodeURIComponent(row.handle)}&select=id`);
    return {
      title: `@${row.handle} invited you to Wrapped Together`,
      description: `A year-end list swap for friends, and friends of friends. Name your top 5 albums, songs or artists of ${LIST_YEAR} and see what everyone else picked.`,
      image: member ? await cardUrl(env, member.id) : null,
    };
  });

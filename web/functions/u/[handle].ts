import { cardUrl, LIST_YEAR, page, rest, topThree, type Env } from '../../preview/preview';

export const onRequestGet: PagesFunction<Env> = ({ request, env, params }) =>
  page(request, env, async () => {
    const handle = String(params.handle).toLowerCase();
    if (!/^[a-z0-9_]{2,20}$/.test(handle)) return null;
    const [member] = await rest<{ id: string; handle: string }[]>(env, `profiles?handle=eq.${handle}&select=id,handle`);
    if (!member) return null;
    const [top, image] = await Promise.all([topThree(env, member.id), cardUrl(env, member.id)]);
    return {
      title: `@${member.handle}'s top ten of ${LIST_YEAR}`,
      description: top.length ? top.join(' · ') : `@${member.handle} hasn't posted a list yet.`,
      image,
    };
  });

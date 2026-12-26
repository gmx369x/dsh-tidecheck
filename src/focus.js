// Tool sets: hides tools that a chat does not need. Unknown and basic tools always stay.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const GROUPS = {
  team: ['agent teams', /^agent_teams_/], papers: ['paper reading', /^(list_papers|transcribe_pdf|search_paper|study_(progress|update))$/],
  images: ['making images', /^(generate_images?|edit_image|decompose_image_layers)$/], screens: ['drawn cards', /^(ui_card|render_ui|validate_dsh_ui)$/],
  messages: ['messengers', /^dsh_im_/], snapshots: ['settings snapshots', /^undo_/],
};
export const SETS = {
  all: { label: 'All tools', hides: [] },
  coding: { label: 'Coding tools', hides: ['team', 'papers', 'images', 'screens', 'messages'] },
  research: { label: 'Research tools', hides: ['team', 'images', 'messages', 'snapshots'] },
  images: { label: 'Image tools', hides: ['team', 'papers', 'messages', 'snapshots'] },
};
const known = id => typeof id === 'string' && Object.hasOwn(SETS, id), KEEP = 500;
export const hiddenIn = (set, names) => { const out = (known(set) ? SETS[set].hides : []).map(g => GROUPS[g][1]); return names.filter(n => out.some(re => re.test(n))); };
export const words = set => SETS[set].hides.map(g => GROUPS[g][0]).join(', ');

export function makeFocus({ dir, hide }) {
  const file = join(dir, 'focus.json'); let data;
  const load = () => { if (data) return data; let v; try { v = JSON.parse(readFileSync(file, 'utf8')); } catch {}
    return data = { standard: known(v?.standard) ? v.standard : 'all', chats: v?.chats && typeof v.chats === 'object' && !Array.isArray(v.chats) ? v.chats : {} }; };
  const save = () => {
    const ids = Object.keys(data.chats); for (const id of ids.slice(0, -KEEP)) delete data.chats[id];
    mkdirSync(dir, { recursive: true }); writeFileSync(file + '.tmp', JSON.stringify(data)); renameSync(file + '.tmp', file);
  };
  const chat = id => { const c = Object.hasOwn(load().chats, id) ? data.chats[id] : undefined; return c && known(c.set) ? c : undefined; };
  return {
    standard(set) { if (!known(set)) return false; load().standard = set; save(); return true; },
    // Changing tools in the middle of a chat would lose DeepSeek's cheaper price for text it already knows.
    choose(id, set) { if (!known(set) || chat(id)?.fixed) return false; load().chats[id] = { set }; save(); return true; },
    first(id, agent) {
      const c = chat(id); if (c?.fixed) return;
      const set = c?.set ?? load().standard; data.chats[id] = { set, fixed: true }; save();
      if (set !== 'all') hide(agent, set);
    },
    opened(id, agent) { const c = chat(id); if (c?.fixed && c.set !== 'all') hide(agent, c.set); },
    view: id => { const c = id ? chat(id) : undefined; return { standard: load().standard, set: c?.set ?? data.standard, fixed: !!c?.fixed }; },
  };
}

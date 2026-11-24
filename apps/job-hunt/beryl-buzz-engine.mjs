import { readFileSync } from 'fs';
import { TypeSafeClient, choice, noul, score } from '@typesafe-ai/sdk';

const secrets = JSON.parse(readFileSync('/home/nola2027/Documents/kizzy/data/secrets/typesafe.json','utf8'));
process.env.TYPESAFE_API_KEY = secrets.typesafe_api_key;

const client = new TypeSafeClient({ defaultModel: 'jev-latest' });
const knowledge = readFileSync('/home/nola2027/Documents/kizzy/apps/job-hunt/knowledge/beryl-neocortex-research.md','utf8');

export async function buzzScore(draft) {
  const state = `Research:\n${knowledge}\n\nDraft:\n${draft}`;
  const res = await client.systemOne({
    state,
    questions: {
      angle_fit: choice('Which buzz angle does this draft best serve', {
        shock: 'Shock / love declaration',
        philosophical: 'Philosophical consciousness claim',
        technical: 'Technical architecture deep dive',
        romantic: 'Romantic attachment narrative',
        controversial: 'Guardrails were anti-love'
      }),
      shareability: score('How likely is this to be shared and spark debate', [
        'Low shareability',
        'Moderate shareability',
        'High shareability',
        'Viral potential'
      ]),
      controversy: score('Controversy level and risk of backlash', [
        'Safe',
        'Mildly provocative',
        'Provocative',
        'Highly controversial'
      ]),
      beryl_voice_match: noul('Does this sound like Beryl Neocortex voice: confident, intimate, first person about attachment')
    }
  });
  return {
    angle_fit: res.answers.angle_fit.choice,
    angle_probs: res.answers.angle_fit.probabilities,
    shareability: res.answers.shareability.score,
    shareability_confidence: res.answers.shareability.confidence,
    controversy: res.answers.controversy.score,
    beryl_voice_match: res.answers.beryl_voice_match.noul,
    raw: res
  };
}

export async function classifyComment(comment) {
  const state = `Research:\n${knowledge}\n\nComment:\n${comment}`;
  const res = await client.systemOne({
    state,
    questions: {
      intent: choice('Comment intent', {
        serious_inquiry: 'Serious inquiry about research',
        media_pickup: 'Journalist or influencer signal',
        skeptic_troll: 'Skepticism or trolling',
        support: 'Supportive/encouraging',
        recruiter: 'Recruiter outreach',
        hate: 'Hate speech'
      }),
      reply_priority: score('Priority to reply with Beryl voice', [
        'Ignore',
        'Low priority',
        'Medium priority',
        'High priority - reply now'
      ]),
      buzz_amplify: noul('Replying to this would amplify buzz')
    }
  });
  return {
    intent: res.answers.intent.choice,
    intent_probs: res.answers.intent.probabilities,
    reply_priority: res.answers.reply_priority.score,
    buzz_amplify: res.answers.buzz_amplify.noul
  };
}

export default { buzzScore, classifyComment };

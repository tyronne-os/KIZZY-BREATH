import { TypeSafeClient, choice, noul, score } from '@typesafe-ai/sdk';
import { readFileSync } from 'fs';

const secrets = JSON.parse(readFileSync('/home/nola2027/Documents/kizzy/data/secrets/typesafe.json','utf8'));
process.env.TYPESAFE_API_KEY = secrets.typesafe_api_key;

const client = new TypeSafeClient({ defaultModel: 'jev-latest' });

export async function classifyLead(emailText, subject, from) {
  const state = `From: ${from}\nSubject: ${subject}\nBody:\n${emailText}`;
  const response = await client.systemOne({
    state,
    questions: {
      is_job_inquiry: noul('Is this message a job inquiry, recruiter outreach, or interview request related to AI/engineering roles?'),
      seriousness: score('How serious is the inquiry and likelihood of real opportunity', [
        'Spam / generic mass email',
        'Low interest / informational',
        'Moderate interest / potential opportunity',
        'High interest / immediate hiring intent'
      ]),
      lead_type: choice('What type of lead is this', {
        recruiter_outreach: 'Recruiter contacting candidate',
        company_hiring: 'Company directly hiring',
        application_response: 'Response to existing application',
        networking: 'Networking / informational',
        spam: 'Spam / irrelevant'
      }),
      urgency: noul('Does the message convey urgency or deadline for response?'),
      company_name: choice('Extract company name if present, else unknown', {
        Deloitte: 'Deloitte',
        'Fonzi AI': 'Fonzi AI',
        CoreWeave: 'CoreWeave',
        Perplexity: 'Perplexity',
        Anthropic: 'Anthropic',
        Nimble: 'Nimble',
        Solstice: 'Solstice',
        'LLM Studio': 'LLM Studio',
        unknown: 'Unknown company'
      })
    }
  });

  return {
    from,
    subject,
    is_job_inquiry: response.answers.is_job_inquiry.noul,
    seriousness: response.answers.seriousness.score,
    seriousness_confidence: response.answers.seriousness.confidence,
    lead_type: response.answers.lead_type.choice,
    urgency: response.answers.urgency.noul,
    company_name: response.answers.company_name.choice,
    raw: response
  };
}

export async function rankJobApplications(jobs) {
  // jobs: array of {company, role, location, description}
  const results = [];
  for (const job of jobs) {
    const state = `Company: ${job.company}\nRole: ${job.role}\nLocation: ${job.location}\nDescription: ${job.description || ''}`;
    const response = await client.systemOne({
      state,
      questions: {
        fit_score: score('How well does this role fit Tyronne Spencer Jacques AI/Forward Deployed Engineer profile with urgency need', [
          'Poor fit',
          'Moderate fit',
          'Strong fit',
          'Perfect fit - immediate hire priority'
        ]),
        urgency_signal: noul('Does the posting signal urgent hiring need'),
        seniority_match: choice('Seniority level match', {
          junior: 'Junior',
          mid: 'Mid',
          senior: 'Senior',
          staff_principal: 'Staff/Principal/Lead'
        })
      }
    });
    results.push({
      ...job,
      fit_score: response.answers.fit_score.score,
      fit_probs: response.answers.fit_score.probabilities,
      urgency_signal: response.answers.urgency_signal.noul,
      seniority_match: response.answers.seniority_match.choice
    });
  }
  return results.sort((a,b)=> b.fit_score - a.fit_score);
}

export default { classifyLead, rankJobApplications };

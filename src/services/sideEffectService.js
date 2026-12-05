const nodemailer = require('nodemailer');
const submissionRepo = require('../repositories/submissionRepo');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'localhost',
  port: Number(process.env.SMTP_PORT || 1025),
  secure: false,
});

async function dispatchSubmissionSideEffect({ submissionId, widgetId, data }) {
  try {
    if (process.env.SIDE_EFFECT_MODE === 'fail') {
      throw new Error('Simulated SMTP/webhook upstream outage');
    }

    await transporter.sendMail({
      from: '"Widget Platform" <noreply@widgetplatform.local>',
      to: 'owner@acme.dev',
      subject: `New Lead Captured (Widget ${widgetId})`,
      text: `Submission ${submissionId} received:\n${JSON.stringify(data, null, 2)}`,
    });

    await submissionRepo.updateSideEffectStatus(submissionId, 'sent');
  } catch (err) {
    console.error(`[SideEffect Alert] Delivery failed for ${submissionId}: ${err.message}`);
    await submissionRepo.updateSideEffectStatus(submissionId, 'failed').catch(() => {});
  }
}

module.exports = { dispatchSubmissionSideEffect };
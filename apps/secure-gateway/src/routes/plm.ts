import { Router } from 'express';
import { type PLMComplianceTracker, TrackerInputError } from '../compliance-trackers';
import type { CoreRouteDeps } from './types';

export function createPlmRouter(
  deps: CoreRouteDeps & { plmTracker: PLMComplianceTracker },
): Router {
  const { requireAuth, log, plmTracker } = deps;
  const router = Router();

  router.post('/plm/requirement', requireAuth(['developer', 'admin']), (req, res) => {
    try {
      plmTracker.setRequirement(req.body?.id);
      const id = plmTracker.getState().activeRequirementId;
      log('info', 'PLM Governance: Registered active requirement.', { id });
      res.json({
        message: `Active requirement ${id} registered and verified.`,
        activeRequirementId: id,
      });
    } catch (error: unknown) {
      if (error instanceof TrackerInputError) {
        res.status(400).json({ error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      log('error', 'Failed to register requirement ID', message);
      res.status(500).json({ error: 'Failed to register requirement' });
    }
  });

  router.post('/plm/drift-verify', requireAuth(['developer', 'admin']), (_req, res) => {
    try {
      plmTracker.verifyDrift();
      log(
        'info',
        'PLM Governance: API and schema contract drift successfully verified and cleared.',
      );
      res.json({ message: 'API schema contract drift verified and cleared.', verified: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      log('error', 'Failed to verify API drift', message);
      res.status(500).json({ error: 'Failed to verify drift' });
    }
  });

  router.post('/plm/feedback', requireAuth(['developer', 'admin']), (req, res) => {
    try {
      const { role, comment, severity } = req.body ?? {};
      plmTracker.addFeedback(role, comment, severity);
      log('info', 'PLM Governance: Received feedback.', { role, severity });
      res.json({
        message: 'Feedback logged successfully',
        aligned: plmTracker.getState().feedbackAligned,
      });
    } catch (error: unknown) {
      if (error instanceof TrackerInputError) {
        res.status(400).json({ error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      log('error', 'Failed to log PLM feedback', message);
      res.status(500).json({ error: 'Failed to log feedback' });
    }
  });

  router.post('/plm/feedback-align', requireAuth(['developer', 'admin']), (req, res) => {
    try {
      const { requirementId, justification } = req.body ?? {};
      plmTracker.alignFeedback(requirementId, justification);
      log('info', 'PLM Governance: Feedback aligned.', { requirementId });
      res.json({ message: 'Feedback aligned successfully', aligned: true });
    } catch (error: unknown) {
      if (error instanceof TrackerInputError) {
        res.status(400).json({ error: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      log('error', 'Failed to align PLM feedback', message);
      res.status(500).json({ error: 'Failed to align feedback' });
    }
  });

  router.get('/plm/state', requireAuth(['developer', 'admin', 'auditor']), (_req, res) => {
    try {
      res.json(plmTracker.getState());
    } catch {
      res.status(500).json({ error: 'Failed to retrieve PLM state' });
    }
  });

  return router;
}

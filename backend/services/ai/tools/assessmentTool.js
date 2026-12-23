// backend/services/ai/tools/assessmentTool.js

const { tool } = require('@langchain/core/tools');
const { z } = require('zod');
const { supabaseAdmin } = require('../../../config/supabase');

// Used by the get_ef_assessment_summary tool
const EF_DIMENSION_LABELS = {
  SistemaAtencionalSupervisor: 'AttentionSupervisorySystem',
  RegulacionDeliberadaEmocion: 'EmotionRegulation',
  MonitorizacionConscieteResponsabilidades: 'MonitoringResponsibilities',
  Verificaciondelaconducta: 'VerificationOfConduct',
  Organizacionelemnetostareas: 'OrganizationOfTasks',
  Controlinhibitorio: 'InhibitoryControl',
  tomadedecisiones: 'DecisionMaking',
};

// Readable names for the coach's prompt (USER CONTEXT block)
const EF_READABLE_LABELS = {
  SistemaAtencionalSupervisor: 'Attention control',
  RegulacionDeliberadaEmocion: 'Emotion regulation',
  MonitorizacionConscieteResponsabilidades: 'Monitoring responsibilities',
  Verificaciondelaconducta: 'Checking own behavior',
  Organizacionelemnetostareas: 'Organizing tasks',
  Controlinhibitorio: 'Inhibitory control',
  tomadedecisiones: 'Decision making',
};

// =========================================================
// PLAIN ASYNC FUNCTIONS
// =========================================================

async function fetchADHDScreening(userId) {
  const { data, error } = await supabaseAdmin
    .from('assessments')
    .select('score, max_score, percentage, predicted_label, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const pct = Number(data.percentage) || 0;
  let level = 'Unknown';
  if (pct >= 70) level = 'High';
  else if (pct >= 45) level = 'Moderate';
  else level = 'Low';

  return {
    asrs_level: level,
    percentage: pct,
    score: data.score ?? null,
    max_score: data.max_score ?? null,
    predicted_label: data.predicted_label,
  };
}

async function fetchEFSummary(userId) {
  const { data, error } = await supabaseAdmin
    .from('ef_assessments')
    .select('dimension_scores, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const scores = data.dimension_scores && typeof data.dimension_scores === 'object' ? data.dimension_scores : {};
  let weakestKey = null;
  let weakestScore = Infinity;
  const dimensions = [];

  for (const [key, val] of Object.entries(scores)) {
    const raw = val?.normalized0to100;
    if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) continue;
    const pct = Number(raw);

    dimensions.push({
      key,
      label: EF_READABLE_LABELS[key] || key,
      pct: Math.round(pct),
      status: val?.approximate === true || val?.status === 'approximate' ? 'approximate' : 'exact',
    });

    if (pct < weakestScore) {
      weakestScore = pct;
      weakestKey = key;
    }
  }

  return {
    weak_ef_dimension: EF_DIMENSION_LABELS[weakestKey] || 'Unknown',
    scores,
    dimensions, // always an array: the coach prompt relies on it
  };
}

// =========================================================
// LANGCHAIN TOOL WRAPPERS
// =========================================================

const getADHDScreeningSummary = tool(
  async (_input, config) => {
    const userId = config?.configurable?.userId;
    if (!userId) return 'Error: no authenticated user in context.';
    try {
      const result = await fetchADHDScreening(userId);
      if (!result) return 'No ADHD screening found.';
      return `ASRS: ${result.percentage}%, Level: ${result.asrs_level}.`;
    } catch (e) {
      return `Error: ${e.message}`;
    }
  },
  {
    name: 'get_adhd_screening_summary',
    description: "Look up the user's most recent ADHD screening result.",
    schema: z.object({}),
  }
);

const getEFAssessmentSummary = tool(
  async (_input, config) => {
    const userId = config?.configurable?.userId;
    if (!userId) return 'Error: no authenticated user in context.';
    try {
      const result = await fetchEFSummary(userId);
      if (!result) return 'No EF assessment found.';
      return `Weakest EF: ${result.weak_ef_dimension}.`;
    } catch (e) {
      return `Error: ${e.message}`;
    }
  },
  {
    name: 'get_ef_assessment_summary',
    description: "Look up the user's most recent EF assessment.",
    schema: z.object({}),
  }
);

module.exports = {
  fetchADHDScreening,
  fetchEFSummary,
  getADHDScreeningSummary,
  getEFAssessmentSummary,
};chy 
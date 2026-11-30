BEGIN;

LOCK TABLE conversations IN ACCESS EXCLUSIVE MODE;

WITH ranked_conversations AS (
  SELECT
    id,
    FIRST_VALUE(id) OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS canonical_id,
    ROW_NUMBER() OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS conversation_rank
  FROM conversations
),
duplicate_conversations AS (
  SELECT id, canonical_id
  FROM ranked_conversations
  WHERE conversation_rank > 1
)
UPDATE messages m
SET conversation_id = d.canonical_id
FROM duplicate_conversations d
WHERE m.conversation_id = d.id;

WITH ranked_conversations AS (
  SELECT
    id,
    FIRST_VALUE(id) OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS canonical_id,
    ROW_NUMBER() OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS conversation_rank
  FROM conversations
),
duplicate_conversations AS (
  SELECT id, canonical_id
  FROM ranked_conversations
  WHERE conversation_rank > 1
)
INSERT INTO conversation_participants (
  conversation_id,
  user_id,
  joined_at,
  last_read_at
)
SELECT
  d.canonical_id,
  cp.user_id,
  MIN(cp.joined_at),
  MAX(cp.last_read_at)
FROM duplicate_conversations d
JOIN conversation_participants cp ON cp.conversation_id = d.id
GROUP BY d.canonical_id, cp.user_id
ON CONFLICT (conversation_id, user_id)
DO UPDATE SET
  joined_at = LEAST(conversation_participants.joined_at, EXCLUDED.joined_at),
  last_read_at = CASE
    WHEN conversation_participants.last_read_at IS NULL THEN EXCLUDED.last_read_at
    WHEN EXCLUDED.last_read_at IS NULL THEN conversation_participants.last_read_at
    ELSE GREATEST(conversation_participants.last_read_at, EXCLUDED.last_read_at)
  END;

WITH ranked_conversations AS (
  SELECT
    id,
    FIRST_VALUE(id) OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS canonical_id,
    ROW_NUMBER() OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS conversation_rank
  FROM conversations
),
latest_updates AS (
  SELECT canonical_id, MAX(c.updated_at) AS updated_at
  FROM ranked_conversations r
  JOIN conversations c ON c.id = r.id
  GROUP BY canonical_id
)
UPDATE conversations c
SET updated_at = u.updated_at
FROM latest_updates u
WHERE c.id = u.canonical_id;

WITH ranked_conversations AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY customer_id, worker_id
      ORDER BY created_at, id
    ) AS conversation_rank
  FROM conversations
)
DELETE FROM conversations c
USING ranked_conversations r
WHERE c.id = r.id
  AND r.conversation_rank > 1;

DROP INDEX IF EXISTS conversations_direct_participants_unique;

CREATE UNIQUE INDEX IF NOT EXISTS conversations_customer_worker_unique_idx
  ON conversations (customer_id, worker_id);

COMMIT;

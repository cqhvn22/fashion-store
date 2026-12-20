-- Keep seed identity independently so a deleted default is not reinserted at startup.
CREATE TABLE policy_seed_history (id UUID PRIMARY KEY);
INSERT INTO policy_seed_history SELECT id FROM knowledge_documents;

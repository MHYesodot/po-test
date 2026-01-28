import neo4j, { Driver } from "neo4j-driver";

const globalForGraph = globalThis as unknown as {
  neo4jDriver?: Driver;
};

function getConfig() {
  const uri = process.env.NEO4J_URI;
  const user = process.env.NEO4J_USER;
  const password = process.env.NEO4J_PASSWORD;
  if (!uri || !user || !password) return null;
  return { uri, user, password };
}

function getDriver(): Driver | null {
  const cfg = getConfig();
  if (!cfg) return null;

  if (!globalForGraph.neo4jDriver) {
    globalForGraph.neo4jDriver = neo4j.driver(
      cfg.uri,
      neo4j.auth.basic(cfg.user, cfg.password),
      {
        disableLosslessIntegers: true,
      },
    );
  }
  return globalForGraph.neo4jDriver;
}

async function run(cypher: string, params: Record<string, unknown>) {
  const driver = getDriver();
  if (!driver) return;

  const session = driver.session();
  try {
    await session.run(cypher, params);
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.warn("[neo4j] write failed", err);
    }
  } finally {
    await session.close();
  }
}

export const graph = {
  async upsertUser(user: { id: string; username: string }) {
    await run(
      "MERGE (u:User {id: $id}) SET u.username = $username",
      { id: user.id, username: user.username },
    );
  },

  async upsertSpace(space: { id: string; slug: string; name: string; type: string }) {
    await run(
      "MERGE (s:Space {id: $id}) SET s.slug = $slug, s.name = $name, s.type = $type",
      { id: space.id, slug: space.slug, name: space.name, type: space.type },
    );
  },

  async followUser(followerId: string, followingId: string) {
    await run(
      "MERGE (a:User {id: $a}) MERGE (b:User {id: $b}) MERGE (a)-[:FOLLOWS]->(b)",
      { a: followerId, b: followingId },
    );
  },

  async unfollowUser(followerId: string, followingId: string) {
    await run(
      "MATCH (a:User {id: $a})-[r:FOLLOWS]->(b:User {id: $b}) DELETE r",
      { a: followerId, b: followingId },
    );
  },

  async friend(aId: string, bId: string) {
    await run(
      "MERGE (a:User {id: $a}) MERGE (b:User {id: $b}) MERGE (a)-[:FRIENDS_WITH]->(b) MERGE (b)-[:FRIENDS_WITH]->(a)",
      { a: aId, b: bId },
    );
  },

  async likePost(userId: string, postId: string) {
    await run(
      "MERGE (u:User {id: $u}) MERGE (p:Post {id: $p}) MERGE (u)-[:LIKED]->(p)",
      { u: userId, p: postId },
    );
  },

  async unlikePost(userId: string, postId: string) {
    await run(
      "MATCH (u:User {id: $u})-[r:LIKED]->(p:Post {id: $p}) DELETE r",
      { u: userId, p: postId },
    );
  },

  async commentPost(userId: string, postId: string) {
    await run(
      "MERGE (u:User {id: $u}) MERGE (p:Post {id: $p}) MERGE (u)-[:COMMENTED]->(p)",
      { u: userId, p: postId },
    );
  },

  async likeProject(userId: string, projectId: string) {
    await run(
      "MERGE (u:User {id: $u}) MERGE (p:Project {id: $p}) MERGE (u)-[:LIKED]->(p)",
      { u: userId, p: projectId },
    );
  },

  async unlikeProject(userId: string, projectId: string) {
    await run(
      "MATCH (u:User {id: $u})-[r:LIKED]->(p:Project {id: $p}) DELETE r",
      { u: userId, p: projectId },
    );
  },

  async commentProject(userId: string, projectId: string) {
    await run(
      "MERGE (u:User {id: $u}) MERGE (p:Project {id: $p}) MERGE (u)-[:COMMENTED]->(p)",
      { u: userId, p: projectId },
    );
  },

  async joinSpace(userId: string, spaceId: string) {
    await run(
      "MERGE (u:User {id: $u}) MERGE (s:Space {id: $s}) MERGE (u)-[:MEMBER_OF]->(s)",
      { u: userId, s: spaceId },
    );
  },

  async followSpace(userId: string, spaceId: string) {
    await run(
      "MERGE (u:User {id: $u}) MERGE (s:Space {id: $s}) MERGE (u)-[:FOLLOWS]->(s)",
      { u: userId, s: spaceId },
    );
  },
};

import { DataTypes, type QueryInterface } from "sequelize";

export const name = "20261209000002-create-diaries";

export async function up({ context: queryInterface }: { context: QueryInterface }) {
  await queryInterface.createTable("diaries", {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      allowNull: false
    },
    user_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: "users", key: "id" },
      onDelete: "CASCADE",
      onUpdate: "CASCADE"
    },
    title: {
      type: DataTypes.STRING(200),
      allowNull: false
    },
    content: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false
    }
  });

  // Serves "list my diaries, newest first" without a full table scan.
  await queryInterface.addIndex("diaries", ["user_id", "created_at"], {
    name: "diaries_user_id_created_at_idx"
  });
}

export async function down({ context: queryInterface }: { context: QueryInterface }) {
  await queryInterface.dropTable("diaries");
}

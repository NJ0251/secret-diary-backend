import { DataTypes, type QueryInterface } from "sequelize";

export const name = "20261209000001-create-users";

export async function up({ context: queryInterface }: { context: QueryInterface }) {
  await queryInterface.createTable("users", {
    id: {
      type: DataTypes.UUID,
      primaryKey: true,
      allowNull: false
    },
    email: {
      type: DataTypes.STRING(254),
      allowNull: false
    },
    password_hash: {
      type: DataTypes.STRING(255),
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

  // Emails are normalised to lower case by the API, so a plain unique index is enough.
  await queryInterface.addIndex("users", ["email"], {
    name: "users_email_unique",
    unique: true
  });
}

export async function down({ context: queryInterface }: { context: QueryInterface }) {
  await queryInterface.dropTable("users");
}

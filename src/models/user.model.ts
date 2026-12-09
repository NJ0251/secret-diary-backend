import {
  type CreationOptional,
  DataTypes,
  type InferAttributes,
  type InferCreationAttributes,
  Model
} from "sequelize";

import { sequelize } from "../db/sequelize.js";

export interface PublicUser {
  id: string;
  email: string;
  createdAt: Date;
}

export class User extends Model<InferAttributes<User>, InferCreationAttributes<User>> {
  declare id: CreationOptional<string>;
  declare email: string;
  declare passwordHash: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;

  /** The only shape of a user that may leave the API. Never includes the hash. */
  toPublic(): PublicUser {
    return { id: this.id, email: this.email, createdAt: this.createdAt };
  }
}

// The schema itself is owned by migrations (src/db/migrations); init() only
// maps the columns. sequelize.sync() is never called.
User.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(255), allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE
  },
  { sequelize, tableName: "users", modelName: "User" }
);

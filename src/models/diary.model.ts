import {
  type CreationOptional,
  DataTypes,
  type ForeignKey,
  type InferAttributes,
  type InferCreationAttributes,
  Model
} from "sequelize";

import { sequelize } from "../db/sequelize.js";
import { User } from "./user.model.js";

export interface PublicDiary {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

export class Diary extends Model<InferAttributes<Diary>, InferCreationAttributes<Diary>> {
  declare id: CreationOptional<string>;
  declare userId: ForeignKey<User["id"]>;
  declare title: string;
  declare content: string;
  declare createdAt: CreationOptional<Date>;
  declare updatedAt: CreationOptional<Date>;

  /** Public shape: the owner id is implied by the authenticated caller. */
  toPublic(): PublicDiary {
    return {
      id: this.id,
      title: this.title,
      content: this.content,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }
}

Diary.init(
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    title: { type: DataTypes.STRING(200), allowNull: false },
    content: { type: DataTypes.TEXT, allowNull: false },
    createdAt: DataTypes.DATE,
    updatedAt: DataTypes.DATE
  },
  { sequelize, tableName: "diaries", modelName: "Diary" }
);

User.hasMany(Diary, { foreignKey: "userId", onDelete: "CASCADE" });
Diary.belongsTo(User, { foreignKey: "userId" });

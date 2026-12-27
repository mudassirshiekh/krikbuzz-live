-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('FAN', 'ADMIN');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'FAN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Match" (
    "id" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "inningsNo" INTEGER NOT NULL DEFAULT 0,
    "startedOver" INTEGER NOT NULL DEFAULT 0,
    "inningsComplete" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Match_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Innings" (
    "matchId" TEXT NOT NULL,
    "inningsNo" INTEGER NOT NULL,
    "cycle" INTEGER NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "bowlingTeam" TEXT NOT NULL,
    "target" INTEGER,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "finalScore" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Innings_pkey" PRIMARY KEY ("matchId","inningsNo")
);

-- CreateTable
CREATE TABLE "Ball" (
    "id" SERIAL NOT NULL,
    "matchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "cycle" INTEGER NOT NULL,
    "inningsNo" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "ballInOver" INTEGER NOT NULL,
    "legal" BOOLEAN NOT NULL,
    "striker" TEXT NOT NULL,
    "nonStriker" TEXT NOT NULL,
    "bowler" TEXT NOT NULL,
    "runsBat" INTEGER NOT NULL,
    "extras" INTEGER NOT NULL,
    "extraType" TEXT,
    "wicket" TEXT,
    "dismissed" TEXT,
    "freeHit" BOOLEAN NOT NULL,
    "score" INTEGER NOT NULL,
    "wickets" INTEGER NOT NULL,
    "legalBalls" INTEGER NOT NULL,
    "battingTeam" TEXT NOT NULL,
    "bowlingTeam" TEXT NOT NULL,
    "target" INTEGER,
    "inningsComplete" BOOLEAN NOT NULL,
    "result" TEXT,
    "commentary" TEXT NOT NULL,
    "aiStatus" TEXT NOT NULL DEFAULT 'pending',
    "aiAttempts" INTEGER NOT NULL DEFAULT 0,
    "aiCommentary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ball_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "inningsNo" INTEGER NOT NULL,
    "over" INTEGER NOT NULL,
    "bucket" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "actualRuns" INTEGER,
    "points" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMP(3),

    CONSTRAINT "Prediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Ball_matchId_cycle_idx" ON "Ball"("matchId", "cycle");

-- CreateIndex
CREATE INDEX "Ball_matchId_inningsNo_over_idx" ON "Ball"("matchId", "inningsNo", "over");

-- CreateIndex
CREATE INDEX "Ball_aiStatus_id_idx" ON "Ball"("aiStatus", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Ball_matchId_seq_key" ON "Ball"("matchId", "seq");

-- CreateIndex
CREATE INDEX "Prediction_matchId_inningsNo_over_status_idx" ON "Prediction"("matchId", "inningsNo", "over", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Prediction_userId_matchId_inningsNo_over_key" ON "Prediction"("userId", "matchId", "inningsNo", "over");

-- CreateIndex
CREATE INDEX "ChatMessage_userId_createdAt_idx" ON "ChatMessage"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ChatMessage_matchId_status_id_idx" ON "ChatMessage"("matchId", "status", "id");

-- AddForeignKey
ALTER TABLE "Prediction" ADD CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


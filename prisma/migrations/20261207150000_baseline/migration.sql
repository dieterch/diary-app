CREATE TABLE "Entry" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "date" DATETIME,
    "note" TEXT,
    "bloodSugar" REAL,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "weight" REAL,
    "pulse" INTEGER,
    "carbs" REAL,
    "insulinBolus" REAL,
    "insulinBasal" REAL,
    "sportType" TEXT,
    "sportMinutes" INTEGER,
    "createdAt" DATETIME DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME
);

CREATE TABLE "User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "username" TEXT NOT NULL UNIQUE,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "createdAt" DATETIME DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME
);

if (process.env.E2E_BUILD_ISOLATE === "1") {
  const tmp = process.env.TMPDIR || "/tmp";
  process.env.DATABASE_PATH = `${tmp}/lifevels-build-${process.pid}.db`;
}

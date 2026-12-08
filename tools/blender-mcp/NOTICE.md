# Vendored: Scales Blender MCP 1.0.0

Copied unchanged from `scales-blender-mcp.zip` (Dec 7 2026) so the v2 art pipeline does not depend on a third-party
GitHub URL at run time. Licence: MIT, as stated in its README and `pyproject.toml`.

What was checked before vendoring:
- The add-on (`addon/scales_blender_mcp.py`) binds a socket to `127.0.0.1` only (port 9888, changeable in its preferences).
- `run_python` executes the bpy code it is sent, by design, the same as Blender's Scripting tab. Click **Stop** in the
  N-panel to cut Claude off.
- It starts subprocesses only for background renders (`blender -b`) and encoding (`ffmpeg`, or Blender's sequencer).
- The MCP server (`src/scales_blender_mcp/server.py`) only talks to that local socket. Its one dependency is `mcp>=1.6`.

Do not edit files here. Lullaby Shift's own Blender code goes in `art-src/`.

# Danchu OrcaSlicer Repair Service

Dockerized headless OrcaSlicer 2.5.4 STL repair service.

## Endpoints
- GET /health — verifies the real OrcaSlicer executable.
- GET /license — OrcaSlicer version, AGPL-3.0-or-later license and source.
- POST /repair — multipart field `file`, returns repaired binary STL.

## Deploy
Create a Render Docker Web Service from this repository. Set Dockerfile path to `repair-service/Dockerfile`, Docker context to repository root, region Singapore, and health check `/health`. Free plan is for initial smoke testing only; production capacity should be sized after testing with real customer files.

## License
OrcaSlicer is distributed under AGPL-3.0-or-later. The source is https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4. Keep this notice and provide the corresponding source to network users as required by the license. Danchu service code is in this directory.

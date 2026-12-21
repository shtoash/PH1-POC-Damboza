# PH1-POC-Damboza

Palm Hills One: interactive property experience (proof of concept).

A static site with no build step:

- **Location**: satellite map with landmarks, routes and drive times.
- **Masterplan**: aerial views joined by rendered transition films (played in reverse when stepping back).
- **Residences**: every home marked on each aerial camera, with type and plot details, plans and renders.
- **Gallery**: renders, homes and films.

Availability and prices are sample values; the plot coding is not yet confirmed by the client.

## Run locally

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
```

Then open http://127.0.0.1:5173.

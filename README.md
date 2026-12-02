# MTB Setup Analyzer

[Open the MTB Setup Analyzer](https://wgm20.github.io/MountainBikeSetupAnalyzer/)

Compare your mountain bike's coil spring rate and frame reach with recorded enduro and downhill setups. Enter your rider and bike measurements, then filter the references by discipline or rider speed. Choose the bottom-out model to compare theoretical drop heights, or switch between raw and height-normalised reach.

The app runs in your browser. GitHub Pages serves it from the root of the `main` branch, and the reference datasets are in `Data.csv` and `Data_Reach.csv`.

To run locally from the repository root, start a static server with `python -m http.server 8000` and open `http://localhost:8000`.

The [original Streamlit app](https://mountainbikesetupanalyzer.streamlit.app/) is also available. Credit to Rowland Jowett for the original prototype.

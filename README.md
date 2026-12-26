# Final Product Godown

Finished-goods pallet allocation, search, dispatch and blending for four godowns. React + Vite, data stored in the browser.

    npm install
    npm run dev      # http://localhost:5190
    npm test         # warehouse rules
    npm run build    # static files in dist/

- `src/lib/engine.js`: every warehouse rule as a pure function (allocation scoring, placement checks, dispatch, blending, import)
- `src/lib/store.js`: the only file that reads or writes storage; replace it to use a central database
- `src/lib/seed.js`: sample stock, and import of backups from the original HTML app
- `src/pages`, `src/components`, `src/styles.css`: interface

Allocation is rule-based scoring, not machine learning. The weights are in `suggest()` in `engine.js`.

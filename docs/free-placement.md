# Free placement

Turn on **Settings > General > Free placement**, then choose **Edit layout**. The switch starts off. Turn it off again to see your saved grid. Turn it back on to resume the free layout.

- Drag a widget or its resize handles. With the move button focused, arrow keys move one pixel and Shift plus an arrow resizes one pixel. Escape cancels a drag.
- Guides show exact alignments without pulling the widget. Gaps stay open. If widgets overlap, the one you moved stays put and the others move down to make room.
- **Tidy up** resets free positions and sizes on this page for the current screen size. This starts again from the grid and keeps its gaps when **Leave space between widgets** is on. Undo can restore the free arrangement.
- Horizontal positions and widths scale with the board. Heights and distances from the top grow with text size. Each wide screen size has its own arrangement. A size with no saved positions starts from its grid. Phones and the narrowest board size always use the regular grid.

## Compatibility

Free edits leave the grid coordinates in page.layouts alone. Each edit saves only the card you changed in an optional item.free field keyed by lg, md or sm. The left and right edges are fractions of board width. Top and height use pixels at the saved row spacing. The most recent edit wins an overlap. Other cards return when space opens, and untouched cards follow later grid edits. The field is absent on untouched grid layouts. Older versions can use the same grid and may discard the extra positions when exporting or resaving.

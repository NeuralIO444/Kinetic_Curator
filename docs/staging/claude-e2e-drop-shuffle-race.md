# The DROP and SHUFFLE browser test reads the tap in one trip

No issue. The test taps SHUFFLE with DROP on, then asks the page twice: is it armed, and has the seed stayed put. On a slow runner the next bar can land between those trips, and the test failed on #3039 with a seed that had moved exactly when it should.

The tap and both readings now happen in one trip to the page. What is checked is the same, and a shuffle that lands at once still fails it. No app change.
